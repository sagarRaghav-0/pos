import {test} from "node:test";
import {strict as A} from "node:assert";
import {practice,fresh,compare,sample,parsePracticeAmount,type Exercise} from "../../frontend/components/pos/paymentPractice";
const first=fresh();
const pending=practice(first,{kind:"start",revision:0});
const response=practice(pending,{kind:"result",value:"Paid",revision:1});
const paid=practice(response,{kind:"check",revision:2});
const refund=(x:Exercise,amount:number)=>practice(x,{kind:"refund",revision:x.revision,amount});
const partial=refund(paid,5000),full=refund(partial,26815);
test("practice starts empty",()=>{A.equal(compare(first).status,"No activity");A.equal(first.paid,0)});
test("pending prevents a second start",()=>{
 A.equal(practice(pending,{kind:"start",revision:1}).attempt,1);
 A.equal(practice(pending,{kind:"check",revision:1}).paid,0);
});
test("failed response and retry",()=>{
 const x=practice(pending,{kind:"result",value:"Failed",revision:1});
 const y=practice(x,{kind:"check",revision:2});
 A.equal(y.stage,"Failed");A.equal(y.paid,0);
 A.equal(practice(y,{kind:"start",revision:3}).attempt,2);
});
test("checking is required before posting a sample payment",()=>{
 A.equal(response.paid,0);A.equal(compare(response).difference,31815);
 A.equal(paid.paid,sample);A.equal(compare(paid).status,"Matched");
});
test("repeat success leaves the total alone",()=>{
 A.equal(practice(paid,{kind:"result",value:"Paid",revision:3}).paid,31815);
 A.equal(practice(paid,{kind:"check",revision:2}).paid,31815);
 A.equal(practice(full,{kind:"result",value:"Paid",revision:full.revision}).stage,"Refunded");
});
test("invalid amounts stay blocked",()=>{
 for(const v of ["","5e1","-1"," 5","0.0001","15.","0","NaN"])A.equal(parsePracticeAmount(v),0);
 A.equal(parsePracticeAmount("50.1"),5010);A.equal(parsePracticeAmount("0.01"),1);
 for(const n of [-1,0,1.1,NaN,Infinity,31816])A.equal(refund(paid,n).returned,0);
 A.equal(refund(pending,1).returned,0);
});
test("partial then full refund",()=>{
 A.equal(partial.stage,"Partly refunded");A.equal(compare(partial).record,26815);
 A.equal(full.stage,"Refunded");A.equal(compare(full).record,0);A.equal(refund(full,1).returned,31815);
});
test("duplicate refund blocked by revision",()=>A.equal(practice(partial,{kind:"refund",amount:5000,revision:3}).returned,5000));
test("delayed statement and sync",()=>{
 const delayed=practice(partial,{kind:"delay",revision:4});
 A.equal(compare(delayed).status,"Mismatch");A.equal(compare(delayed).difference,5000);
 A.equal(refund(delayed,1).returned,5000);
 A.equal(compare(practice(delayed,{kind:"sync",revision:5})).difference,0);
});
test("reset rejects a stale event",()=>{
 const reset=practice(full,{kind:"reset",revision:full.revision});
 A.equal(reset.stage,"Ready");A.equal(reset.log.length,0);
 A.equal(practice(reset,{kind:"result",value:"Paid",revision:1}).paid,0);
});
test("every possible partial amount reconciles to the paise",()=>{
 for(let n=1;n<sample;n++){
    const a=refund(paid,n);
    A.equal(compare(a).record,sample-n);A.equal(compare(refund(a,sample-n)).record,0);
 }
});
