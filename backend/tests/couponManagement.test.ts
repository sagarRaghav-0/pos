import {test} from "node:test";
import {strict as a} from "node:assert";
import {active,changeOffer,campaignCodes,parseOffer} from "../src/services/offers";

const old=parseOffer({code:"SAVE20",kind:"Percent",target:"All",value:2000,limit:5,perCustomer:2,first:false,
    cap:0,minimum:0,start:"",end:"",from:"",until:"",days:[0,1,2,3,4,5,6]});
const revised={...old,value:1000,code:"SAVE10"};
const edit=changeOffer([old],{op:"edit",code:old.code,rule:revised},0);
const archived=changeOffer(edit.updated,{op:"archive",code:"SAVE10"},1);
test("legacy edit preserves original bill and reserves previous code",()=>{
    a.equal(old.value,2000);a.equal(edit.before?.value,2000);a.equal(edit.next.value,1000);
    a.deepEqual(campaignCodes(edit.next),["SAVE20","SAVE10"]);
    a.throws(()=>changeOffer(edit.updated,{op:"create",rule:old},1));
});
test("duplicate starts paused and independent of source aliases",()=>{
    const copy=changeOffer(edit.updated,{op:"duplicate",code:"SAVE10",rule:{...edit.next,code:"NEW"}},1);
    a.deepEqual(campaignCodes(copy.next),["NEW"]);a.equal(copy.sourceCode,"SAVE10");
    a.equal(copy.next.enabled,false);a.equal(copy.updated.length,2);
    a.throws(()=>changeOffer(edit.updated,{op:"duplicate",code:"SAVE10",rule:edit.next},1));
});
test("archive blocks sales, edits and code reuse, restore stays paused",()=>{
    a.equal(active({...archived.next,enabled:true}),false);
    for(const op of ["toggle","edit","archive","create"])a.throws(()=>changeOffer(archived.updated,{op,code:"SAVE10",enabled:true,rule:revised},2));
    const restored=changeOffer(archived.updated,{op:"restore",code:"SAVE10"},2);
    a.equal(active(restored.next),false);a.equal(restored.next.archived,false);
    a.equal(active(changeOffer(restored.updated,{op:"toggle",code:"SAVE10",enabled:true},3).next),true);
});
test("edited status and version come from stored record",()=>{
    const r=changeOffer([{...old,enabled:false}],{op:"edit",code:old.code,rule:{...revised,enabled:true,revision:42,archived:true}},3);
    a.equal(r.next.enabled,false);a.equal(r.next.archived,false);a.equal(r.next.revision,4);
});
test("invalid edits, wrong IDs and duplicate names fail",()=>{
    a.throws(()=>changeOffer([old,revised],{op:"edit",code:old.code,rule:revised},0));
    a.throws(()=>changeOffer([old],{op:"edit",code:old.code,rule:{...old,value:0}},0));
    a.throws(()=>changeOffer([old],{op:"restore",code:old.code},0));
    a.throws(()=>changeOffer([old],{op:"edit",code:"MISSING",rule:old},0));
});
