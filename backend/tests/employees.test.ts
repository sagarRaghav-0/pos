import {test} from "node:test";
import {strict as assert} from "node:assert";
import {profile,activity,issueCode,staffDigest,changeLabel} from "../src/services/staff";
const seed={role:"CASHIER",name:" Meera ",phone:"+919999999999"};
test("new assignments start active and trim names",()=>assert.deepEqual(profile(seed,true),{...seed,name:"Meera",isActive:true}));
for(const role of ["MANAGER","CASHIER","KITCHEN","SERVING","DELIVERY"])test("allow "+role,()=>assert.equal(profile({...seed,role},true).role,role));
for(const bad of [{role:"OWNER"},{role:{"$ne":""}},{clerkUserId:"another"},{outletId:"b"},{businessId:"x"},{name:" "},{phone:"123"},{isActive:true},{revision:1}]){
    test("reject "+JSON.stringify(bad),()=>assert.throws(()=>profile({...seed,...bad},true)));
}
test("edits require a revision and explicit status",()=>{
    for(const revision of [undefined,"1",1.5,-1])assert.throws(()=>profile({...seed,isActive:true,revision},false));
    assert.throws(()=>profile({...seed,revision:0,isActive:"false"},false));
    assert.equal(profile({...seed,revision:0,isActive:false},false).isActive,false);
});
test("link lifetime, rotation and formatting",()=>{
    const a=issueCode(50);
    assert.equal(+a.expires,600050);
    assert.equal(staffDigest(a.code.toLowerCase().replaceAll("-"," ")),a.digest);
    assert.notEqual(issueCode().digest,a.digest);
    assert.throws(()=>staffDigest({$ne:null}));
    assert.throws(()=>staffDigest("x"));
});
test("activity only includes this person's actions newest first",()=>{
    const events=activity([{_id:"abcdef01-1234",createdBy:"other",createdAt:new Date(),payment:{at:new Date(30),by:"a"},kitchenHistory:[{status:"READY",by:"b",at:new Date(24)}],edits:[{by:"a",at:new Date(14)}]}],"a");
    assert.deepEqual(events.map(e=>e.label),["Recorded payment · #ABCDEF01","Edited order · #ABCDEF01"]);
});
test("limit order history",()=>assert.equal(activity(Array.from({length:70},()=>({_id:"a",createdBy:"a",createdAt:new Date()})),"a").length,50));
test("role and activation are logged together",()=>{
    const a={role:"KITCHEN",isActive:true},b={role:"CASHIER",isActive:false};
    assert.equal(changeLabel(null,a),"Assigned as KITCHEN");
    assert.equal(changeLabel(a,b),"KITCHEN → CASHIER · Deactivated");
    assert.match(changeLabel(b,a),/Reactivated/);
});
test("nullable Mongoose history skips unknown actors and dates",()=>{
    const events=activity([{_id:"12345678",edits:[{at:null,by:"a"},{at:new Date(1),by:null}],
        kitchenHistory:[{by:"a",at:new Date(2),status:null},{by:"a",at:null,status:"READY"}]}],"a");
    assert.deepEqual(events,[{at:new Date(2),label:"Kitchen update · #12345678"}]);
});
test("directory assignments accept duties without login and support linking later",()=>{
    const entry=profile({...seed,duty:" Tables 2–6 "},true);
    assert.equal(entry.duty,"Tables 2–6");
    const next=profile({...entry,revision:0,duty:"Counter",code:issueCode().code},false);
    assert.match(changeLabel(entry,next),/Work assignment/);
    assert.equal("code" in next,false);
});
test("reject malformed assignments and client controlled login state",()=>{
    for(const bad of [{directoryOnly:false},{code:"bad"},{duty:"x".repeat(121)},{duty:{}},{duty:"x\ny"}])
        assert.throws(()=>profile({...seed,...bad},true));
});
test("pasted delivery assignments trim spreadsheet whitespace on create and edit",()=>{
    const person={name:"Test",phone:"",role:"DELIVERY"};
    for(const duty of ["Hisar delivery zone","\tHisar delivery zone\t","Hisar\tdelivery zone\r\n"]){
        assert.equal(profile({...person,duty},true).duty,"Hisar delivery zone");
        assert.equal(profile({...person,duty,revision:0,isActive:true},false).duty,"Hisar delivery zone");
    }
    assert.equal(profile({...person,duty:"\t"},true).duty,"");
    assert.equal(profile({...person,duty:"a".repeat(120)+"\t"},true).duty?.length,120);
    assert.throws(()=>profile({...person,duty:"a".repeat(121)},true),/exceeds/);
    assert.throws(()=>profile({...person,duty:"a\0b"},true),/hidden/);
});
